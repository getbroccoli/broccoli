import { useQuery } from "@getbroccoli/web-sdk/data";
import { ArrowRight, Lightbulb } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import {
  BackToReview,
  type SetupInviteSearch,
  SetupStepForm,
  useSetupFrame,
} from "@getbroccoli/web-sdk/setup";
import { HolidayCalendarPicker, isUkCalendar } from "@getbroccoli/web-sdk/terms";
import { Button } from "@getbroccoli/web-sdk/ui";

import { BankHolidaysOfYearDocument, TimeOffStepDocument } from "../__generated__/graphql";

import { AllowanceCards } from "./AllowanceCards";
import { AlsoReady } from "./AlsoReady";
import { LocationCalendars } from "./LocationCalendars";
import { Question } from "./Question";
import { defaultCalendarOf, timeOffChoiceOf } from "./setupCalendars";
import { readTimeOffSetup, saveTimeOffSetup, type TimeOffSetupState } from "./timeOffChoice";
import { DEFAULT_ANNUAL_LEAVE_POLICY_KEY, DEFAULT_WEEK } from "./timeOffOptions";
import { useLocationCalendars } from "./useLocationCalendars";
import { UkOnlyPolicyNotice } from "./UkOnlyPolicyNotice";
import { WeekCards } from "./WeekCards";
import { t } from "../i18n";

type Props = {
  /** Who uses Broccoli's answers, carried through when the owner came back from it. */
  search: SetupInviteSearch;
};

/**
 * "Company defaults", after Approve: the company's defaults, one holiday allowance and working week
 * for everyone, and whose public holidays apply: one calendar for everyone when the staff file has no
 * locations, else each location's, Broccoli's AI suggesting them from the names. Nothing is saved
 * on the server here: the choice goes with setup's last page.
 */
export function TimeOffStep({ search }: Props) {
  // Kept in the tab on every change, so a reload or Back to the review keeps the owner's choices.
  const [state, setState] = useState(readTimeOffSetup);
  const [calendarMissing, setCalendarMissing] = useState(false);
  const questions = useRef<HTMLDivElement>(null);
  const { picked } = state;
  const change = (next: Partial<TimeOffSetupState>) => {
    const changed = { ...state, ...next };
    setState(changed);
    saveTimeOffSetup(changed);
  };
  // Setup data keeps no history, and the person's agent may change it meanwhile.
  const { data, error } = useQuery(TimeOffStepDocument, { fetchPolicy: "cache-and-network" });
  const { Layout, goNext, previous } = useSetupFrame();

  const locations = data?.import.readyLocations ?? [];
  const hasLocations = locations.length > 0;
  const { calendarOf, checking, suggested } = useLocationCalendars(locations, picked);

  const chosen = locations.flatMap(({ name, peopleCount: count }) => {
    const calendar = calendarOf(name);
    return calendar ? [{ name, calendar, peopleCount: count }] : [];
  });
  const peopleCount = data?.import.readyEmployeeCount ?? 0;
  const withoutLocation =
    peopleCount - locations.reduce((sum, { peopleCount: count }) => sum + count, 0);
  const defaultCalendar = defaultCalendarOf(state.calendar, chosen, withoutLocation);
  const calendars = new Set([defaultCalendar, ...chosen.map(({ calendar }) => calendar)]);
  const everyoneInUk = [...calendars].every(isUkCalendar);
  // One total for everyone needs one calendar for everyone, known only once each location has its own.
  const oneUkCalendar =
    data !== undefined &&
    everyoneInUk &&
    calendars.size === 1 &&
    chosen.length === locations.length;
  const { data: bankHolidays } = useQuery(BankHolidaysOfYearDocument, {
    variables: { calendar: defaultCalendar, year: new Date().getFullYear() },
    skip: !oneUkCalendar,
  });

  // The policy with public holidays included is the UK's legal minimum, so only the UK is offered it.
  const allPolicies = data?.timeOffSetup.annualLeavePolicies ?? [];
  const policies = allPolicies.filter(({ bankHolidaysOnTop }) => everyoneInUk || bankHolidaysOnTop);
  const policyKey =
    policies.find(({ key }) => key === state.policyKey)?.key ??
    policies[0]?.key ??
    DEFAULT_ANNUAL_LEAVE_POLICY_KEY;
  const unofferedPick = allPolicies.find(({ key }) => key === state.policyKey && key !== policyKey);
  const week = state.week ?? DEFAULT_WEEK;

  const go = (next: Partial<TimeOffSetupState>) => {
    change(next);
    goNext(search);
  };
  const turnOn = () => {
    if (chosen.length < locations.length) {
      setCalendarMissing(true);
      // The locations sit below the fold; focus scrolls the first one still to choose into view.
      questions.current?.querySelector<HTMLElement>("[data-missing] button")?.focus();
      return;
    }
    go({
      // The calendars on screen become the owner's, so a later visit keeps them whatever the model says then.
      picked: Object.fromEntries(chosen.map(({ name, calendar }) => [name, calendar])),
      timeOff: timeOffChoiceOf(chosen, defaultCalendar, {
        workingWeek: week,
        annualLeavePolicyKey: policyKey,
      }),
    });
  };

  return (
    <Layout
      title={t("setup.timeOff.title")}
      description={
        peopleCount === 1
          ? t("setup.timeOff.descriptionOne")
          : t("setup.timeOff.description", { count: String(peopleCount) })
      }
      width="wide"
    >
      <SetupStepForm
        width="wide"
        onSubmit={turnOn}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            {previous && <BackToReview to={previous} />}
            <div className="ml-auto flex flex-wrap items-center gap-3">
              <Button type="button" variant="ghost" size="lg" onClick={() => go({ timeOff: null })}>
                {t("setup.timeOff.skip")}
              </Button>
              {/* Not before the suggestions arrive, so it never saves a calendar the owner hasn't seen. */}
              <Button
                type="submit"
                size="lg"
                className="h-10 gap-2 px-4"
                disabled={!data || checking}
              >
                {t("setup.timeOff.useDefaults")}
                <ArrowRight weight="bold" aria-hidden />
              </Button>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-7 xl:flex-row-reverse xl:items-start">
          <p className="flex items-start gap-2 self-start rounded-lg bg-brand-soft px-3 py-2 text-[13px] leading-snug text-brand-deep xl:w-64 xl:shrink-0">
            <Lightbulb size={16} aria-hidden className="mt-px shrink-0" />
            {t("setup.timeOff.tip")}
          </p>
          <div ref={questions} className="@container flex min-w-0 flex-1 flex-col gap-7">
            <Question
              number={1}
              title={t("setup.timeOff.allowanceTitle")}
              hint={t("setup.timeOff.allowanceHint")}
            >
              <AllowanceCards
                policies={policies}
                selectedKey={policyKey}
                everyoneInUk={everyoneInUk}
                bankHolidays={(oneUkCalendar && bankHolidays?.publicHolidays.length) || null}
                onSelect={(key) => change({ policyKey: key })}
              />
            </Question>
            <Question
              number={2}
              title={t("setup.timeOff.weekTitle")}
              hint={t("setup.timeOff.weekHint")}
            >
              <WeekCards selected={week} onSelect={(next) => change({ week: next })} />
            </Question>
            <Question
              number={3}
              title={t("setup.timeOff.bankHolidaysTitle")}
              hint={
                !hasLocations
                  ? t("setup.timeOff.oneCalendarHint")
                  : checking
                    ? t("setup.timeOff.checking")
                    : suggested
                      ? t("setup.timeOff.locationsHintSuggested")
                      : t("setup.timeOff.locationsHint")
              }
            >
              {hasLocations ? (
                <LocationCalendars
                  locations={locations}
                  calendarOf={calendarOf}
                  checking={checking}
                  onPick={(name, next) => change({ picked: { ...picked, [name]: next } })}
                  withoutLocation={{
                    peopleCount: withoutLocation,
                    calendar: defaultCalendar,
                    onPick: (calendar) => change({ calendar }),
                  }}
                />
              ) : (
                <HolidayCalendarPicker
                  label={t("setup.timeOff.everyoneCalendar")}
                  value={defaultCalendar}
                  onChange={(calendar) => change({ calendar })}
                />
              )}
            </Question>
            {unofferedPick && <UkOnlyPolicyNotice picked={unofferedPick} selected={policies[0]} />}
            {calendarMissing && chosen.length < locations.length && (
              <p role="alert" className="text-sm text-destructive">
                {t("setup.timeOff.calendarMissing")}
              </p>
            )}
            <AlsoReady />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {t("setup.timeOff.loadFailed")}
              </p>
            )}
          </div>
        </div>
      </SetupStepForm>
    </Layout>
  );
}
