import { OptionCard } from "@getbroccoli/web-sdk/ui";

import type { Policy } from "./timeOffOptions";
import { t } from "../i18n";

type Props = {
  /** Most common first. */
  policies: readonly Policy[];
  selectedKey: Policy["key"];
  /** Whether everyone's calendar is a UK one. */
  everyoneInUk: boolean;
  /** This year's bank holidays when everyone has one UK calendar, for "days off in all"; else null. */
  bankHolidays: number | null;
  onSelect: (policyKey: Policy["key"]) => void;
};

/** The Annual leave everyone gets, a card per standard policy: "**20** days". */
export function AllowanceCards({
  policies,
  selectedKey,
  everyoneInUk,
  bankHolidays,
  onSelect,
}: Props) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-3">
      {policies.map((policy, index) => (
        <OptionCard
          key={policy.key}
          name="allowance"
          value={policy.key}
          selected={selectedKey}
          onSelect={onSelect}
          title={
            <span className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-2xl leading-tight font-semibold tracking-tight tabular-nums">
                {policy.daysForFiveDayWeek}
              </span>
              <span className="text-sm font-normal text-muted-foreground">
                {t("setup.timeOff.days")}
              </span>
              {everyoneInUk && index === 0 && (
                <span className="ml-auto self-center rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-deep">
                  {t("setup.timeOff.mostCommon")}
                </span>
              )}
            </span>
          }
          hint={onTopHint(policy, everyoneInUk, bankHolidays)}
        />
      ))}
    </div>
  );
}

/** What a policy does with public holidays; the one that includes them is the UK's legal minimum. */
function onTopHint(policy: Policy, everyoneInUk: boolean, bankHolidays: number | null): string {
  if (!policy.bankHolidaysOnTop) return t("setup.timeOff.bankHolidaysIncluded");
  if (!everyoneInUk) return t("setup.timeOff.publicHolidaysOff");
  if (bankHolidays === null) return t("setup.timeOff.bankHolidaysOnTopByCalendar");
  return t("setup.timeOff.bankHolidaysOnTop", {
    total: String(policy.daysForFiveDayWeek + bankHolidays),
  });
}
