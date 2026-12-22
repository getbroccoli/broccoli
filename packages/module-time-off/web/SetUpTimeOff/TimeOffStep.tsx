import { useQuery } from "@getbroccoli/web-sdk/data";
import { ArrowRight, Lightbulb } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import {
  BackToReview,
  type SetupInviteSearch,
  SetupStepForm,
  useSetupFrame,
} from "@getbroccoli/web-sdk/setup";
import { Button } from "@getbroccoli/web-sdk/ui";

import { type BankHolidayCalendar, TimeOffStepDocument } from "../__generated__/graphql";
import type { TurnOnTimeOffInput } from "../__generated__/schema";

import { AllowanceCards } from "./AllowanceCards";
import { AlsoReady } from "./AlsoReady";
import { LocationCalendars } from "./LocationCalendars";
import { NationCards } from "./NationCards";
import { Question } from "./Question";
import { readTimeOffSetup, saveTimeOffSetup, type TimeOffSetupState } from "./timeOffChoice";
import {
  DEFAULT_ANNUAL_LEAVE_POLICY_KEY,
  DEFAULT_NATION,
  DEFAULT_WEEK,
  NATIONS,
} from "./timeOffOptions";
import { useLocationNations } from "./useLocationNations";
import { WeekCards } from "./WeekCards";
import { t } from "../i18n";

type Props = {
  /** Who uses Broccoli's answers, carried through when the owner came back from it. */
  search: SetupInviteSearch;
};

/**
 * "Company defaults", after Approve: the company's defaults, one holiday allowance and working week
 * for everyone, and whose bank holidays apply: one nation for everyone when the staff file has no
 * locations, else each location's, Broccoli's AI suggesting them from the names. Nothing is saved
 * on the server here: the choice goes with setup's last page.
 */
export function TimeOffStep({ search }: Props) {
  // Kept in the tab on every change, so a reload or Back to the review keeps the owner's choices.
  const [state, setState] = useState(readTimeOffSetup);
  const [nationMissing, setNationMissing] = useState(false);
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
  const { nationOf, checking, suggested } = useLocationNations(locations, picked);

  const policies = data?.timeOffSetup.annualLeavePolicies ?? [];
  const policyKey =
    policies.find(({ key }) => key === state.policyKey)?.key ??
    policies[0]?.key ??
    DEFAULT_ANNUAL_LEAVE_POLICY_KEY;
  const week = state.week ?? DEFAULT_WEEK;
  const nation = state.nation ?? DEFAULT_NATION;
  const holidaysOf = (calendar: BankHolidayCalendar) =>
    data?.timeOffSetup.bankHolidayCalendars.find((entry) => entry.calendar === calendar)
      ?.countThisYear ?? 0;
  const peopleCount = data?.import.readyEmployeeCount ?? 0;
  const withoutLocation =
    peopleCount - locations.reduce((sum, { peopleCount: count }) => sum + count, 0);
  const peopleIn = (calendar: BankHolidayCalendar) =>
    locations
      .filter(({ name }) => nationOf(name) === calendar)
      .reduce((sum, { peopleCount: count }) => sum + count, 0) +
    (calendar === DEFAULT_NATION ? withoutLocation : 0);
  // People without a location start on England and Wales whenever the file has locations.
  const defaultNation = hasLocations ? DEFAULT_NATION : nation;
  const calendarsInUse = hasLocations
    ? NATIONS.filter((calendar) => peopleIn(calendar) > 0)
    : [nation];

  const nationsKnown = locations.every(({ name }) => nationOf(name));

  const go = (next: Partial<TimeOffSetupState>) => {
    change(next);
    goNext(search);
  };
  const turnOn = () => {
    const chosen = locations.flatMap(({ name }) => {
      const calendar = nationOf(name);
      return calendar ? [{ name, calendar }] : [];
    });
    if (chosen.length < locations.length) {
      setNationMissing(true);
      // The locations sit below the fold; focus scrolls the first one still to choose into view.
      questions.current?.querySelector<HTMLSelectElement>("select:invalid")?.focus();
      return;
    }
    go({
      // The nations on screen become the owner's, so a later visit keeps them whatever the model says then.
      picked: Object.fromEntries(chosen.map(({ name, calendar }) => [name, calendar])),
      timeOff: choiceOf(chosen, defaultNation, {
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
              {/* Not before the suggestions arrive, so it never saves a nation the owner hasn't seen. */}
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
                bankHolidays={
                  nationsKnown && calendarsInUse.length === 1
                    ? holidaysOf(calendarsInUse[0]!)
                    : null
                }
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
                  nationOf={nationOf}
                  checking={checking}
                  holidaysOf={holidaysOf}
                  onPick={(name, next) => change({ picked: { ...picked, [name]: next } })}
                  withoutLocation={withoutLocation}
                />
              ) : (
                <NationCards
                  selected={nation}
                  holidaysOf={holidaysOf}
                  onSelect={(next) => change({ nation: next })}
                />
              )}
            </Question>
            {nationMissing && locations.some(({ name }) => !nationOf(name)) && (
              <p role="alert" className="text-sm text-destructive">
                {t("setup.timeOff.nationMissing")}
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

/** What setup's last page sends: terms for each nation in use, and each location's nation. */
function choiceOf(
  locations: readonly { name: string; calendar: BankHolidayCalendar }[],
  defaultNation: BankHolidayCalendar,
  defaults: Pick<TurnOnTimeOffInput["terms"][number], "workingWeek" | "annualLeavePolicyKey">,
): TurnOnTimeOffInput {
  const inUse = new Set([defaultNation, ...locations.map(({ calendar }) => calendar)]);
  return {
    terms: NATIONS.filter((nation) => inUse.has(nation)).map((nation) => ({
      bankHolidayCalendar: nation,
      ...defaults,
    })),
    locationTerms: locations.map(({ name, calendar }) => ({
      locationName: name,
      bankHolidayCalendar: calendar,
    })),
    defaultBankHolidayCalendar: defaultNation,
  };
}
