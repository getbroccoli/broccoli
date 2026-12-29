import { PersonLine } from "@getbroccoli/web-sdk/people";
import { useQuery } from "@getbroccoli/web-sdk/data";
import { CaretDown } from "@phosphor-icons/react";
import { useState } from "react";
import { dateRange } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { BookingPeopleDocument } from "../__generated__/graphql";
import { modeOf } from "../timeOffRequestText";

import { BookingSummary } from "./BookingSummary";
import { DatesPane } from "./DatesPane";
import { DayByDayPane } from "./DayByDayPane";
import { Field } from "./Field";
import { TypeMenu } from "./TypeMenu";
import { WhoPicker } from "./WhoPicker";

import { dialogWords, unpickedMode, modeForType } from "../timeOffText";
import { useBookingDraft } from "./useBookingDraft";
import { useSaveTimeOff } from "./useSaveTimeOff";
import { t } from "../i18n";

type Props = {
  /** The person and day a day click or the panel opens it with. */
  employeeId?: string;
  date?: string;
  viewerEmployeeId: string | null;
  onClose: () => void;
  /** Opens the booking a refusal clashes with, on its first clashing date. */
  onOpenBooking: (timeOffId: string, date: string) => void;
};

type Pane = "dates" | "days" | null;

/**
 * Books time off for someone, or asks for one's own with approval, as the viewer may for the person
 * picked: who, type, dates and half days, its cost and the balance after.
 */
export function BookTimeOffDialog({
  employeeId,
  date,
  viewerEmployeeId,
  onClose,
  onOpenBooking,
}: Props) {
  const draft = useBookingDraft({ employeeId, date });
  const [pane, setPane] = useState<Pane>(employeeId && !date ? "dates" : date ? "days" : null);
  const people = (
    useQuery(BookingPeopleDocument).data?.employees.edges.map(({ node }) => node) ?? []
  ).filter(({ canCreate }) => canCreate !== "NOT_ALLOWED");
  const person = people.find(({ id }) => id === draft.employeeId);
  const personMode =
    (person ? modeOf(person.canCreate) : unpickedMode(people.map(({ canCreate }) => canCreate))) ??
    "book";
  const type = draft.types?.find(({ timeOffType }) => timeOffType.id === draft.typeId);
  const mode = modeForType(personMode, type?.timeOffType.approval ?? null);
  const { save, saving } = useSaveTimeOff({ draft, mode, person, viewerEmployeeId, onClose });
  const preview = draft.preview;
  const window = bookingWindow();
  const current = draft.currentPreview;
  const canSave = Boolean(
    person && draft.input && type && current && !current.refusal && current.cost > 0 && !saving,
  );
  const words = dialogWords(mode, canSave ? current!.cost : null);
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        closeLabel={t("timeOff.details.close")}
        size="m"
        className={cn(
          "max-sm:flex max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-full max-sm:flex-col max-sm:rounded-none",
          pane && "sm:max-w-5xl",
        )}
      >
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
        </DialogHeader>
        <fieldset
          disabled={saving}
          className={cn(
            "grid min-w-0 gap-6 disabled:[&_button]:opacity-50",
            pane && "md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]",
          )}
        >
          <div className="flex min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
            <Field label={t("timeOff.dialog.who")}>
              {people.length === 1 && person ? (
                // Someone who may only ask for their own time off has nobody else to pick.
                <PersonLine person={person} />
              ) : (
                <WhoPicker
                  people={people}
                  person={person}
                  onPick={(id) => {
                    draft.pickPerson(id);
                    if (!draft.range) setPane("dates");
                  }}
                />
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("timeOff.dialog.type")}>
                <TypeMenu draft={draft} firstName={person?.firstName ?? ""} mode={personMode} />
              </Field>
              <Field label={t("timeOff.dialog.dates")}>
                <Button
                  type="button"
                  variant="outline"
                  aria-expanded={pane === "dates"}
                  onClick={() => setPane(pane === "dates" ? null : "dates")}
                  className={cn(
                    "justify-between font-normal",
                    !draft.range && "text-muted-foreground",
                  )}
                >
                  {draft.range
                    ? dateRange(draft.range.from, draft.range.until)
                    : t("timeOff.dialog.pickDates")}
                  <CaretDown aria-hidden className="text-muted-foreground" />
                </Button>
              </Field>
            </div>
            {draft.previewFailed && (
              <p role="alert" className="text-sm text-destructive">
                {t("timeOff.dialog.previewFailed")}
              </p>
            )}
            {person && type && preview && draft.input && !draft.previewFailed && (
              <BookingSummary
                draft={draft}
                firstName={person.firstName}
                mode={mode}
                typeName={type?.timeOffType.name ?? null}
                window={window}
                onToggleDays={() => setPane(pane === "days" ? null : "days")}
                onOpenBooking={onOpenBooking}
              />
            )}
            {person && (
              <Field
                htmlFor="time-off-note"
                label={
                  mode === "book"
                    ? t("timeOff.dialog.note", { name: person.firstName })
                    : t("timeOff.dialog.noteForApprover")
                }
                hint={t("timeOff.dialog.optional")}
              >
                <textarea
                  id="time-off-note"
                  value={draft.note}
                  maxLength={1000}
                  onChange={(event) => draft.setNote(event.target.value)}
                  placeholder={t("timeOff.dialog.notePlaceholder")}
                  rows={2}
                  className="min-h-14 resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                />
              </Field>
            )}
          </div>
          {pane && (
            <aside className="flex min-h-0 flex-col gap-3 rounded-xl bg-sidebar p-4">
              <header className="flex justify-between text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                {pane === "dates" ? t("timeOff.dialog.pickDates") : t("timeOff.dialog.dayByDay")}
                <button
                  type="button"
                  onClick={() => setPane(null)}
                  className="hover:text-foreground"
                >
                  {t("timeOff.dialog.hide")}
                </button>
              </header>
              {pane === "dates" ? (
                <DatesPane draft={draft} window={window} />
              ) : (
                <DayByDayPane draft={draft} firstName={person?.firstName ?? ""} />
              )}
            </aside>
          )}
        </fieldset>
        <DialogFooter className="items-center max-sm:mt-auto max-sm:shrink-0 max-sm:rounded-none sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {person ? words.footer : t("timeOff.dialog.pickWho")}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              {t("timeOff.dialog.cancel")}
            </Button>
            <Button type="button" disabled={!canSave} onClick={() => void save()}>
              {words.button}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** From the start of this leave year to the end of the next; every standard leave year starts on 1 January. */
function bookingWindow(): { from: string; until: string } {
  // shortcut: assumes leave years from 1 January, as every standard policy has; the API refuses others.
  const year = Number(companyToday().slice(0, 4));
  return { from: `${year}-01-01`, until: `${year + 1}-12-31` };
}
