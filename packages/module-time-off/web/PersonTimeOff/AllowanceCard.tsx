import { CaretDown, DotsThree } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { formatDayCount } from "@getbroccoli/web-sdk/format";
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import type { PersonTimeOff_EmployeeFragment } from "../__generated__/graphql";
import { t } from "../i18n";

import { AdjustAllowanceDialog } from "./AdjustAllowanceDialog";
import { AllowanceHistory } from "./AllowanceHistory";
import { ownAllowance } from "./allowanceHistoryText";
import { carryOverSentences } from "./carryOverText";
import type { StartingBalanceKind } from "./startingBalance";
import { StartingBalanceDialog } from "./StartingBalanceDialog";
import { TimeOffFigure } from "./TimeOffFigure";
import { waitingLine } from "../timeOffRequestText";

type TimeOffType = NonNullable<PersonTimeOff_EmployeeFragment["timeOffTypes"]>[number];

type Props = {
  employeeId: string;
  type: TimeOffType;
  /** The leave year as the section shows it, and whether this card names its own. */
  period: { label: string; shownOnCard: boolean };
  /** Set for who may adjust the balance: the person's first name and whether the reader is them. */
  adjustFor?: { firstName: string; isReader: boolean };
};

/** One balance's figures, its history on demand and, for who may, changes to it. */
export function AllowanceCard({ employeeId, type, period, adjustFor }: Props) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [starting, setStarting] = useState<StartingBalanceKind | null>(null);
  const historyId = useId();
  const carriedOver = type.carriedOver ?? 0;
  const allowanceId = type.allowanceId;

  return (
    <section
      aria-label={type.timeOffType.name}
      className="overflow-hidden rounded-xl border border-border"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-sidebar px-3 py-2">
        <h3 className="text-[13px] font-medium">
          {type.timeOffType.name}
          {period.shownOnCard && (
            <span className="ml-2 font-normal text-muted-foreground">{period.label}</span>
          )}
        </h3>
        {adjustFor && allowanceId && (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setAdjusting(true)}>
              {t("people.panel.timeOff.adjust.open")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("people.panel.timeOff.more", { type: type.timeOffType.name })}
                  />
                }
              >
                <DotsThree weight="bold" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto">
                <DropdownMenuItem onClick={() => setStarting("EXTRA_DAYS")}>
                  {t("people.panel.timeOff.startingBalance.openExtra")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setStarting("ALL_LEFT")}>
                  {t("people.panel.timeOff.startingBalance.openAll")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
      <dl
        className={cn(
          "grid grid-cols-2 gap-x-2 gap-y-3 px-3 py-2.5",
          carriedOver === 0 ? "sm:grid-cols-4" : "sm:grid-cols-5",
        )}
      >
        <TimeOffFigure
          label={t("people.panel.timeOff.entitlement")}
          value={formatDayCount(ownAllowance(type.entitlement ?? 0, carriedOver))}
        />
        {carriedOver !== 0 && (
          <TimeOffFigure
            label={t("people.panel.timeOff.carriedOver")}
            value={formatDayCount(carriedOver)}
          />
        )}
        {/* Nothing is taken where public holidays come on top of the allowance. */}
        {!!type.bankHolidays && (
          <TimeOffFigure
            label={t("people.panel.timeOff.bankHolidays")}
            value={formatDayCount(type.bankHolidays)}
          />
        )}
        <TimeOffFigure label={t("people.panel.timeOff.used")} value={formatDayCount(type.used)} />
        <TimeOffFigure
          label={t("people.panel.timeOff.remaining")}
          value={formatDayCount(type.remaining ?? 0)}
          emphasis
        />
      </dl>
      {carryOverSentences(type).map((sentence) => (
        <p key={sentence} className="px-3 pb-2.5 text-[13px] text-muted-foreground">
          {sentence}
        </p>
      ))}
      {waitingLine(type.waiting) && (
        <p className="px-3 pb-2.5 text-[13px] text-amber-900">{waitingLine(type.waiting)}</p>
      )}
      {allowanceId && (
        <>
          <div className="px-1.5 pb-1.5">
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={historyOpen}
              aria-controls={historyId}
              onClick={() => setHistoryOpen((open) => !open)}
            >
              {t("people.panel.timeOff.history.show")}
              <CaretDown className={cn("transition-transform", historyOpen && "rotate-180")} />
            </Button>
          </div>
          <div id={historyId}>
            {historyOpen && (
              <AllowanceHistory
                employeeId={employeeId}
                allowanceId={allowanceId}
                reverseFor={adjustFor}
              />
            )}
          </div>
        </>
      )}
      {adjusting && adjustFor && allowanceId && (
        <AdjustAllowanceDialog
          allowanceId={allowanceId}
          person={adjustFor}
          typeName={type.timeOffType.name}
          period={period.label}
          remaining={type.remaining ?? 0}
          onClose={() => setAdjusting(false)}
        />
      )}
      {starting && adjustFor && allowanceId && (
        <StartingBalanceDialog
          allowanceId={allowanceId}
          type={type}
          person={adjustFor}
          initialKind={starting}
          onClose={() => setStarting(null)}
        />
      )}
    </section>
  );
}
