import { PayloadFailure, usePayloadMutation, useQuery } from "@getbroccoli/web-sdk/data";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { addDays } from "@getbroccoli/web-sdk/format";
import { companyToday, versionOn } from "@getbroccoli/web-sdk/terms";

import {
  PersonRulesSinceDocument,
  type OwnRulesPayloadFragment,
  SetOwnRulesDocument,
  StopOfferingDocument,
  type RuleSource,
  type TimeOffBalanceKind,
  type TimeOffRulesInput,
  TermsTypeOfferDocument,
  UseTermsRulesDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";
import { forgetOwnRulesChange } from "../cache";

import {
  ownRulesSavedToast,
  ownRulesSaveLine,
  ownRulesStopLine,
  termsRulesSavedToast,
  termsRulesSaveLine,
} from "./ownRulesText";
import { rulesBefore, rulesDateError } from "./ownRulesForm";
import {
  carryOverError,
  carryOverValuesOf,
  type PolicyRulesInput,
  policyRulesInputOf,
  type PolicyRulesValues,
} from "../Rules/carryOverValues";
import { daysError, rulesValuesOf } from "../Rules/rulesValues";

/** Why the server refused an own rules save, as the payload says. */
export type OwnRulesFailure = NonNullable<OwnRulesPayloadFragment["error"]>;

/** What a type row edits: the person's own rules, a return to their terms' rules, or a stop. */
export type OwnRulesMode = "own" | "terms" | "stop";

/** The rules form with the date it applies from. */
export type OwnRulesDraft = PolicyRulesValues & { startDate: string };

/** A person's rules for a type from a date, and where they come from; null rules: their own stop. */
export type PersonRules = {
  source: RuleSource;
  startDate: string;
  endDate?: string | null;
  rules: { balance: TimeOffBalanceKind } | null;
};

/** The terms a person is on on a date. */
export type TermsOn = (date: string) => { termsId: string; termsName: string } | null;

/** One person's open rules edit for one type on the Employment terms tab, for the row and the footer. */
export interface OwnRulesEdit {
  mode: OwnRulesMode | null;
  /** The type being edited; null while closed. */
  timeOffTypeId: string | null;
  draft: OwnRulesDraft;
  earliest: string;
  /** What saving does; null while the form can't be saved. */
  line: string | null;
  error: string | null;
  changed: boolean;
  saving: boolean;
  open: (start: {
    mode: OwnRulesMode;
    timeOffType: { id: string; name: string; defaultRules: TimeOffRulesInput };
    /** The rules the form starts from; null to start from the type's default rules. */
    current: PolicyRulesInput | null;
    earliest: string;
    termsOn: TermsOn;
  }) => void;
  edit: (draft: OwnRulesDraft) => void;
  close: () => void;
  save: () => Promise<void>;
}

/** A person's rules edit for a type: closed until `open`, then the rules or date picked and its save. */
export function useOwnRulesEdit(person: { employeeId: string; firstName: string }): OwnRulesEdit {
  const { employeeId, firstName } = person;
  const [opened, setOpened] = useState<Parameters<OwnRulesEdit["open"]>[0] | null>(null);
  const [draft, setDraft] = useState<OwnRulesDraft | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // A pending save belongs to the opening that submitted it, not a later draft.
  const opening = useRef(0);
  const [setOwn, setting] = usePayloadMutation(SetOwnRulesDocument, {
    update: (cache) => forgetOwnRulesChange(cache, employeeId),
  });
  const [returnToTerms, returning] = usePayloadMutation(UseTermsRulesDocument, {
    update: (cache) => forgetOwnRulesChange(cache, employeeId),
  });
  const [stopOffering, stopping] = usePayloadMutation(StopOfferingDocument, {
    update: (cache) => forgetOwnRulesChange(cache, employeeId),
  });
  const today = companyToday();
  const shown = draft ?? closedDraft(today);
  const { terms, termsRules } = useTermsRules(opened, shown.startDate);
  const termsOffer = termsRules === undefined ? null : termsRules !== null;
  const { versions, loadFailed } = useRulesSince(employeeId, opened);
  const formError =
    opened && formErrorOf(opened, shown, { versions, termsBalance: termsRules?.balance ?? null });
  const close = () => {
    opening.current++;
    setOpened(null);
    setDraft(null);
    setFailure(null);
  };
  return {
    mode: opened?.mode ?? null,
    timeOffTypeId: opened?.timeOffType.id ?? null,
    draft: shown,
    earliest: opened?.earliest ?? today,
    line:
      opened && versions && !formError
        ? saveLineOf(opened, {
            firstName,
            startDate: shown.startDate,
            today,
            versions,
            terms,
            termsOffer,
          })
        : null,
    error: loadFailed
      ? t("ownRules.loadFailed", { name: firstName })
      : (failure ?? formError ?? null),
    changed: isChanged(opened, draft),
    saving: setting.loading || returning.loading || stopping.loading,
    open: (start) => {
      opening.current++;
      setOpened(start);
      setDraft(startDraftOf(start));
    },
    edit: (changed) => {
      setDraft(changed);
      setFailure(null);
    },
    close,
    save: async () => {
      if (!opened || !versions || formError) return;
      const submittedOpening = opening.current;
      setFailure(null);
      const input = {
        employeeId,
        timeOffTypeId: opened.timeOffType.id,
        startDate: shown.startDate,
      };
      try {
        await (opened.mode === "own"
          ? setOwn({ variables: { input: { ...input, rules: policyRulesInputOf(shown) } } })
          : opened.mode === "stop"
            ? stopOffering({ variables: { input } })
            : returnToTerms({ variables: { input } }));
        if (submittedOpening !== opening.current) return;
        toast(
          savedToastOf(opened, {
            firstName,
            startDate: shown.startDate,
            terms,
            termsOffer: termsOffer ?? true,
          }),
        );
        close();
      } catch (error) {
        if (submittedOpening === opening.current) {
          setFailure(failureOf(error));
        }
      }
    },
  };
}

type Opened = Parameters<OwnRulesEdit["open"]>[0];

/**
 * The terms a return gives the person back to on `startDate`, and their rules for the type then:
 * null when they don't offer it, undefined while loading.
 */
function useTermsRules(opened: Opened | null, startDate: string) {
  const terms = opened?.termsOn(startDate) ?? null;
  const read = useQuery(TermsTypeOfferDocument, {
    variables: { termsId: terms?.termsId ?? "", timeOffTypeId: opened?.timeOffType.id ?? "" },
    skip: opened?.mode !== "terms" || !terms,
  });
  const versions = read.data?.terms?.timeOff[0]?.versions;
  return { terms, termsRules: versions && versionOn(versions, startDate) };
}

/**
 * The person's rules for the open type from the day before the earliest "Applies from" on,
 * undefined while loading or after the read failed; reopening the form reads them again.
 */
function useRulesSince(employeeId: string, opened: Opened | null) {
  const read = useQuery(PersonRulesSinceDocument, {
    variables: { id: employeeId, from: addDays(opened?.earliest ?? companyToday(), -1) },
    skip: !opened,
    // The versions since a day are computed on the server from the person's terms periods.
    fetchPolicy: "network-only",
  });
  const versions = read.data?.employee?.employmentTerms?.timeOff?.find(
    ({ timeOffType }) => timeOffType.id === opened?.timeOffType.id,
  )?.versions;
  return { versions, loadFailed: read.error !== undefined };
}

/** What saving does; null while whether the terms offer the type is loading. */
function saveLineOf(
  start: Opened,
  {
    firstName,
    startDate,
    today,
    versions,
    terms,
    termsOffer,
  }: {
    firstName: string;
    startDate: string;
    today: string;
    versions: readonly PersonRules[];
    terms: { termsName: string } | null;
    termsOffer: boolean | null;
  },
): string | null {
  const values = { firstName, typeName: start.timeOffType.name, startDate, today };
  if (start.mode === "stop") return ownRulesStopLine(values);
  if (start.mode === "own") {
    const onDate = versionOn(versions, startDate);
    return ownRulesSaveLine({
      ...values,
      alreadyOwn: onDate?.source === "THEIR_OWN" && onDate.rules !== null,
      offer: !onDate?.rules,
    });
  }
  return termsOffer === null
    ? null
    : termsRulesSaveLine({ ...values, termsName: terms?.termsName ?? "", termsOffer });
}

/** The toast after a save. */
function savedToastOf(
  start: Opened,
  {
    firstName,
    startDate,
    terms,
    termsOffer,
  }: {
    firstName: string;
    startDate: string;
    terms: { termsName: string } | null;
    termsOffer: boolean;
  },
): string {
  const typeName = start.timeOffType.name;
  if (start.mode === "own") return ownRulesSavedToast(firstName, typeName);
  return termsRulesSavedToast({
    firstName,
    typeName,
    termsName: terms?.termsName ?? "",
    termsOffer: start.mode === "terms" && termsOffer,
    startDate,
  });
}

/** What the form holds while closed. */
function closedDraft(today: string): OwnRulesDraft {
  return {
    balance: "NO_BALANCE",
    days: "",
    onTop: true,
    carryOver: carryOverValuesOf(null),
    startDate: today,
  };
}

/** Whether the open form differs from how it opened. */
function isChanged(opened: Opened | null, draft: OwnRulesDraft | null): boolean {
  return (
    opened !== null &&
    draft !== null &&
    JSON.stringify(draft) !== JSON.stringify(startDraftOf(opened))
  );
}

/** The form as it opens: the rules it starts from, from the start of this leave year. */
function startDraftOf(start: Opened): OwnRulesDraft {
  return {
    ...rulesValuesOf(start.current ?? start.timeOffType.defaultRules),
    carryOver: carryOverValuesOf(start.current?.carryOver),
    startDate: start.earliest,
  };
}

/**
 * Why the form can't be saved: the date, invalid days or carry-over, or a change of how the type counts
 * from the day before off the start of a leave year; null when it can.
 */
function formErrorOf(
  start: Opened,
  draft: OwnRulesDraft,
  {
    versions,
    termsBalance,
  }: { versions: readonly PersonRules[] | undefined; termsBalance: TimeOffBalanceKind | null },
): string | null {
  const days = start.mode === "own" ? (daysError(draft) ?? carryOverError(draft)) : undefined;
  return (
    rulesDateError({
      startDate: draft.startDate,
      earliest: start.earliest,
      before: (versions && rulesBefore(versions, draft.startDate)?.rules?.balance) ?? null,
      // Ending rules partway through a leave year is allowed.
      balance: start.mode === "own" ? draft.balance : start.mode === "terms" ? termsBalance : null,
    }) ??
    days ??
    null
  );
}

/** What the form says when the server refuses the save. */
function failureOf(error: unknown): string {
  const refused = error instanceof PayloadFailure ? (error.payloadError as OwnRulesFailure) : null;
  // The server names the type and the booked days.
  if (refused?.__typename === "ConflictError") return refused.message;
  const fields = refused?.__typename === "InvalidInputError" ? refused.fields : [];
  return fields.some(({ code }) => code === "not_leave_year_start")
    ? t("ownRules.countsDate")
    : t("ownRules.failed");
}
