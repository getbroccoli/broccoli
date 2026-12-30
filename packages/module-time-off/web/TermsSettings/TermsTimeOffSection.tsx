import { PayloadFailure, usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { useState } from "react";
import { toast } from "sonner";
import {
  CancelChangeDialog,
  rowBefore,
  type SettingsTerms,
  type TermsSectionProps,
} from "@getbroccoli/web-sdk/terms";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import {
  CancelTermsTimeOffChangeDocument,
  CancelTermsTimeOffStopDocument,
  DiscardTermsTimeOffRulesDocument,
  SaveTermsTimeOffStopDocument,
  TermsTimeOffDocument,
} from "../__generated__/graphql";

import { t } from "../i18n";
import { AddTimeOffTypeDialog } from "../TimeOffSettings";
import { TERMS_TIME_OFF_REFETCH, type TimeOffRow } from "./termsTimeOffQueries";
import { TimeOffRuleRow } from "./TimeOffRuleRow";
import type { TermsRulesEdit } from "./useTermsRulesEdit";
import { RulesEditor } from "../Rules/RulesEditor";
import { ruleSummary } from "../Rules/rulesText";

type Version = TimeOffRow["versions"][number];

/**
 * Each time off type's rules on the terms today, or "Not offered here", with planned and
 * unpublished rules under them, and adding a type.
 */
export function TermsTimeOffSection({ terms, edit, requestOpen }: TermsSectionProps) {
  // The edit time off's `useEdit` made, handed back by the record.
  const rulesEdit = edit as TermsRulesEdit;
  // Read again on each opening, as the record is: types may have been added meanwhile.
  const { data, error, refetch } = useQuery(TermsTimeOffDocument, {
    variables: { id: terms.id },
    fetchPolicy: "cache-and-network",
  });
  const rows = data?.terms?.timeOff;
  const [adding, setAdding] = useState(false);
  const changes = useRulesChanges(terms);
  const open = rulesEdit.rules;
  return (
    <section aria-labelledby="terms-time-off" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="terms-time-off" className="text-[17px] font-semibold">
          {t("terms.timeOff.title")}
        </h3>
        <p className="text-[13px] text-muted-foreground">{t("terms.timeOff.description")}</p>
      </div>
      {/* Also over rows already shown: a type just added stays missing until read again. */}
      {error ? (
        <p role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("terms.timeOff.loadFailed")}
          <Button variant="ghost" size="sm" onClick={() => void refetch()}>
            {t("terms.retry")}
          </Button>
        </p>
      ) : (
        !rows && (
          <div className="flex flex-col gap-2.5">
            {Array.from({ length: 4 }, (_, row) => (
              <Skeleton key={row} className="h-20 rounded-xl" />
            ))}
          </div>
        )
      )}
      <fieldset disabled={changes.busy} className="flex min-w-0 flex-col gap-2.5">
        <ul className="flex flex-col gap-2.5">
          {(rows ?? []).map((row) => (
            <TimeOffRuleRow
              key={row.timeOffType.id}
              row={row}
              termsName={terms.name}
              open={
                open?.timeOffTypeId === row.timeOffType.id
                  ? {
                      dirty: rulesEdit.dirty,
                      summary: rulesEdit.summary,
                      editor: <RulesEditor draft={open.draft} onChange={rulesEdit.change} />,
                    }
                  : null
              }
              onEdit={() => requestOpen(() => rulesEdit.edit(row.timeOffType.id))}
              onStop={() => void changes.stop(row)}
              onCancelPlanned={(version) => changes.askRules(row, version)}
              onCancelStop={(version) => changes.askStop(row, version)}
              onDiscard={() => row.unpublished && void changes.discard(row.unpublished.id)}
            />
          ))}
        </ul>
      </fieldset>
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        disabled={!rows}
        onClick={() => setAdding(true)}
      >
        {t("terms.timeOff.add")}
      </Button>
      {adding && (
        <AddTimeOffTypeDialog
          refetch={[TermsTimeOffDocument]}
          onClose={() => setAdding(false)}
          onAdded={(timeOffType) => requestOpen(() => rulesEdit.offer(timeOffType))}
        />
      )}
      <CancelChangeDialog
        body={changes.body}
        pending={changes.pending}
        onConfirm={changes.confirm}
        onClose={changes.close}
      />
    </section>
  );
}

/** A planned change waiting for "Cancel change" to be confirmed, with what stays once it goes. */
type Planned = { kind: "rules" | "stop"; assignmentId: string; body: string };

/** Stopping, discarding, and cancelling planned rules or stops on the terms, each saying how it went. */
function useRulesChanges(terms: SettingsTerms) {
  const [planned, setPlanned] = useState<Planned | null>(null);
  const options = { refetch: TERMS_TIME_OFF_REFETCH };
  const [saveStop, stopping] = usePayloadMutation(SaveTermsTimeOffStopDocument, options);
  const [discardRules, discarding] = usePayloadMutation(DiscardTermsTimeOffRulesDocument, options);
  const [cancelRules, cancellingRules] = usePayloadMutation(
    CancelTermsTimeOffChangeDocument,
    options,
  );
  const [cancelStop, cancellingStop] = usePayloadMutation(CancelTermsTimeOffStopDocument, options);
  return {
    busy: stopping.loading || discarding.loading,
    body: planned?.body ?? null,
    pending: cancellingRules.loading || cancellingStop.loading,
    // Stop saves a draft, like an edit; Publish ends the rules from its date.
    stop: async ({ timeOffType }: TimeOffRow) => {
      try {
        await saveStop({
          variables: { input: { termsId: terms.id, timeOffTypeId: timeOffType.id } },
        });
        toast(t("terms.edit.saved", { what: timeOffType.name, terms: terms.name }));
      } catch {
        toast.error(t("terms.edit.saveFailed"));
      }
    },
    discard: async (versionId: string) => {
      try {
        await discardRules({ variables: { input: { versionId } } });
        toast(t("terms.edit.discarded"));
      } catch {
        toast.error(t("terms.edit.discardFailed"));
      }
    },
    askRules: (row: TimeOffRow, version: Version) => setPlanned(rulesChange(terms, row, version)),
    /** Cancelling a planned stop goes by the rules it ends. */
    askStop: (row: TimeOffRow, version: Version) =>
      setPlanned({
        kind: "stop",
        assignmentId: version.id,
        body: t("terms.edit.stopStays", { type: row.timeOffType.name, terms: terms.name }),
      }),
    close: () => setPlanned(null),
    confirm: () => {
      if (!planned) return;
      const cancel = planned.kind === "rules" ? cancelRules : cancelStop;
      void cancel({ variables: { input: { assignmentId: planned.assignmentId } } })
        .then(() => toast(t("terms.edit.cancelled")))
        .catch((error: unknown) => {
          // The server says why the change stays: started meanwhile, or already gone.
          const failure =
            error instanceof PayloadFailure ? (error.payloadError as { message: string }) : null;
          toast.error(failure?.message ?? t("terms.edit.cancelFailed"));
        })
        .finally(() => setPlanned(null));
    },
  };
}

/** Cancelling a planned rules change, saying what stays once it goes. */
function rulesChange(terms: SettingsTerms, row: TimeOffRow, version: Version): Planned {
  const before = rowBefore(row.versions, version.startDate);
  const values = {
    type: row.timeOffType.name,
    people: peopleText(terms.peopleCount),
    terms: terms.name,
  };
  const fromAllowance = before?.balance === "BALANCE_FROM_ALLOWANCE";
  return {
    kind: "rules",
    assignmentId: version.id,
    body: before
      ? t(fromAllowance ? "terms.edit.rulesStaysAt" : "terms.edit.rulesStays", {
          ...values,
          rule: ruleSummary(before),
        })
      : t("terms.edit.offerStays", values),
  };
}

/** "the 6 people" or "the 1 person". */
function peopleText(people: number): string {
  return people === 1
    ? t("terms.edit.onePerson")
    : t("terms.edit.people", { count: String(people) });
}
