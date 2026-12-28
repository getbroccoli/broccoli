import { useViewer } from "@getbroccoli/web-sdk/people";
import { useQuery } from "@getbroccoli/web-sdk/data";
import { WorkspaceMenuDocument } from "@getbroccoli/web-sdk/graphql";
import { CalendarPlus, CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { useDeferredValue, useState } from "react";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Button, Input } from "@getbroccoli/web-sdk/ui";

import { WhosOutDocument } from "./__generated__/graphql";

import { BookingDetailsDialog } from "./BookingDetailsDialog";
import { BookTimeOffDialog } from "./BookTimeOffDialog";
import { MonthHolidays } from "./MonthHolidays";
import { holidaysInMonth } from "./holidaysInMonth";
import type { timeOffSearch } from "./timeOffSearch";
import { TimeOffSettingsMenu } from "./TimeOffSettingsMenu";
import { headerButtons, monthRange, shiftMonth } from "./timeOffText";
import { WhosOutGrid } from "./WhosOutGrid";
import { t } from "./i18n";

// Typed here, not by the app's router, so the module also checks on its own.
type TimeOffSearch = ReturnType<typeof timeOffSearch>;

const MONTH_TITLE = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Everyone's time off, a month at a time; whoever may book or ask for time off starts it here. */
export function TimeOffPage() {
  const { month, book }: TimeOffSearch = useSearch({ from: "/_authenticated/time-off" });
  const navigate = useNavigate({ from: "/time-off" });
  const me = useViewer();
  const range = monthRange(month);
  const { data, error, refetch } = useQuery(WhosOutDocument, { variables: range });
  const buttons = headerButtons(
    data?.employees.edges.map(({ node }) => node) ?? [],
    me.employee?.id ?? null,
  );
  const company = useQuery(WorkspaceMenuDocument, { fetchPolicy: "cache-first" }).data?.company;
  const [filter, setFilter] = useState("");
  const query = useDeferredValue(filter.trim().toLowerCase());
  // The id only: the booking is found in the month shown, which may still be loading.
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [localBooking, setBooking] = useState<{ employeeId?: string; date?: string } | null>(null);
  // `?book=<id>` (from a person's panel) opens the dialog for them, and Back closes it again.
  const booking = localBooking ?? (book ? { employeeId: book } : null);
  const people = (data?.employees.edges ?? [])
    .map(({ node }) => node)
    .filter(({ whosOut }) => whosOut.days.some(({ kind }) => kind !== "NOT_EMPLOYED"));
  const shown = people.filter(({ firstName, lastName }) =>
    `${firstName} ${lastName}`.toLowerCase().includes(query),
  );
  const goTo = (next: string) =>
    void navigate({ search: (previous: TimeOffSearch) => ({ ...previous, month: next }) });
  const opened = people
    .flatMap((person) => person.whosOut.timeOff.map((timeOff) => ({ timeOff, person })))
    .find(({ timeOff }) => timeOff.id === openedId);
  const closeBooking = () => {
    setBooking(null);
    if (book)
      void navigate({ search: (previous: TimeOffSearch) => ({ ...previous, book: undefined }) });
  };

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 pb-6">
        <title>{`${t("timeOff.title")} · ${t("app.name")}`}</title>
        <div className="flex flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-[26px] leading-tight font-semibold tracking-tight outline-none"
          >
            {t("timeOff.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {company?.name
              ? t("timeOff.subtitle", { company: company.name })
              : t("timeOff.subtitleNoCompany")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TimeOffSettingsMenu />
          {buttons.forSomeone && (
            <Button variant="outline" onClick={() => setBooking({})}>
              {t("timeOff.bookForSomeone")}
            </Button>
          )}
          {buttons.own && (
            <Button onClick={() => setBooking({ employeeId: me.employee?.id })}>
              <CalendarPlus aria-hidden />
              {buttons.own === "book" ? t("timeOff.book") : t("timeOff.request")}
            </Button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 pb-4">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("timeOff.previousMonth")}
          onClick={() => goTo(shiftMonth(month, -1))}
        >
          <CaretLeft aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("timeOff.nextMonth")}
          onClick={() => goTo(shiftMonth(month, 1))}
        >
          <CaretRight aria-hidden />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => goTo(companyToday().slice(0, 7))}>
          {t("timeOff.today")}
        </Button>
        <h2 className="text-[15px] font-medium">{MONTH_TITLE.format(Date.parse(range.from))}</h2>
        <Input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={t("timeOff.filter")}
          aria-label={t("timeOff.filter")}
          className="max-sm:w-full sm:ml-auto sm:w-56"
        />
      </div>

      {error ? (
        <p className="text-sm text-muted-foreground">
          {t("timeOff.loadFailed")}{" "}
          <Button variant="link" onClick={() => void refetch()}>
            {t("timeOff.retry")}
          </Button>
        </p>
      ) : data && people.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("timeOff.nobodyThisMonth")}</p>
      ) : (
        data && (
          <>
            <MonthHolidays holidays={holidaysInMonth(people)} />
            {shown.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("timeOff.nobodyByThatName")}</p>
            ) : (
              <WhosOutGrid
                people={shown}
                range={range}
                today={companyToday()}
                onOpen={(timeOff) => setOpenedId(timeOff.id)}
                onBook={(employeeId, date) => setBooking({ employeeId, date })}
              />
            )}
          </>
        )
      )}

      {booking && (
        <BookTimeOffDialog
          employeeId={booking.employeeId}
          date={booking.date}
          viewerEmployeeId={me.employee?.id ?? null}
          onClose={closeBooking}
          onOpenBooking={(timeOffId, date) => {
            setOpenedId(timeOffId);
            // The clash shows once its month is on the page and holds it, booked since or not.
            if (date.slice(0, 7) === month) void refetch();
            else goTo(date.slice(0, 7));
          }}
        />
      )}
      {opened && (
        <BookingDetailsDialog
          employeeId={opened.person.id}
          timeOff={opened.timeOff}
          person={opened.person}
          viewerEmployeeId={me.employee?.id ?? null}
          onClose={() => setOpenedId(null)}
        />
      )}
    </>
  );
}
