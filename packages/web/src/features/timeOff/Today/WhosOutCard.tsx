import { useQuery } from "@apollo/client/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { TodayWhosOutDocument, type TodayWhosOutQuery } from "@/__generated__/graphql";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/features/employees";
import { fortnightFrom, LoadFailed } from "@/features/today";
import { dateRange } from "@/lib/formatDate";
import type { TodayCardProps } from "@/lib/modules";

import { t } from "../i18n";
import { teamOf } from "./teamOf";
import { whosOutSoon } from "./whosOutSoon";

type Person = TodayWhosOutQuery["employees"]["edges"][number]["node"];
type Scope = "team" | "everyone";

/** Today's Who's out, once everyone's fortnight has loaded. */
export function WhosOutCard({ viewerId, today }: TodayCardProps) {
  // Bookings and decisions change it without a write here, so revisits read it again.
  const { data, error, refetch } = useQuery(TodayWhosOutDocument, {
    variables: fortnightFrom(today),
    fetchPolicy: "cache-and-network",
  });
  if (!data) {
    return (
      <Card title={t("today.out.title")}>
        {error && <LoadFailed onRetry={() => void refetch()} />}
      </Card>
    );
  }
  return (
    <WhosOut
      people={data.employees.edges.map(({ node }) => node)}
      viewerId={viewerId}
      today={today}
    />
  );
}

type Props = TodayCardProps & { people: readonly Person[] };

/**
 * Others' approved time off today and in the next two weeks, for the viewer's team or everyone;
 * each person opens their panel.
 */
function WhosOut({ people, viewerId, today }: Props) {
  const team = viewerId ? teamOf(people, viewerId) : new Set<string>();
  const [chosen, setScope] = useState<Scope>("team");
  // Without a team, or once it is gone, everyone is the only choice.
  const scope = team.size > 0 ? chosen : "everyone";
  const others = people.filter(
    ({ id }) => id !== viewerId && (scope === "everyone" || team.has(id)),
  );
  const out = whosOutSoon(others, today);
  const nobody = out.today.length === 0 && out.upcoming.length === 0;

  return (
    <Card
      title={t("today.out.title")}
      action={
        <>
          {team.size > 0 && (
            <div
              role="group"
              aria-label={t("today.out.scope")}
              className="flex rounded-lg bg-muted p-0.5"
            >
              {SCOPES.map((option) => (
                <Button
                  key={option}
                  size="xs"
                  variant={scope === option ? "outline" : "ghost"}
                  aria-pressed={scope === option}
                  onClick={() => setScope(option)}
                >
                  {t(`today.out.scope.${option}`)}
                </Button>
              ))}
            </div>
          )}
          <Link
            to="/time-off"
            search={{ month: today.slice(0, 7) }}
            className="text-sm font-medium hover:underline"
          >
            {t("today.out.seeAll")}
          </Link>
        </>
      }
    >
      {nobody ? (
        <p className="text-sm text-muted-foreground">
          {t(scope === "team" ? "today.out.nobodyOnTeam" : "today.out.nobody")}
        </p>
      ) : (
        LISTS.map(({ list, label }) => {
          const absences = out[list].slice(0, SHOWN);
          return (
            absences.length > 0 && (
              <div key={list} className="flex flex-col gap-2.5">
                <h3 className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  {t(label)}
                </h3>
                <ul className="flex flex-col gap-3">
                  {absences.map(({ person, timeOff }) => (
                    <li key={timeOff.id}>
                      <Link
                        to="/people/$employeeId"
                        params={{ employeeId: person.id }}
                        className="group/person flex items-center gap-3"
                      >
                        <Avatar
                          url={person.avatarUrl}
                          firstName={person.firstName}
                          lastName={person.lastName}
                        />
                        <div className="grid min-w-0 flex-1 gap-0.5">
                          <span className="truncate text-sm font-medium group-hover/person:underline">
                            {person.firstName} {person.lastName}
                          </span>
                          {/* The type is private to who may read the person's time off. */}
                          <span className="truncate text-xs text-muted-foreground">
                            {timeOff.timeOffType?.name ?? t("today.out.off")}
                          </span>
                        </div>
                        <span className="text-sm whitespace-nowrap tabular-nums">
                          {dateRange(timeOff.startDate, timeOff.endDate)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )
          );
        })
      )}
    </Card>
  );
}

const SCOPES: Scope[] = ["team", "everyone"];
const LISTS = [
  { list: "today", label: "today.out.today" },
  { list: "upcoming", label: "today.out.upcoming" },
] as const;
/** Per list; Time off shows everyone. */
const SHOWN = 8;
