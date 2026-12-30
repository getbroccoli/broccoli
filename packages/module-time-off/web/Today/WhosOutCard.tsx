import { useQuery } from "@getbroccoli/web-sdk/data";
import { Link, personPath } from "@getbroccoli/web-sdk/router";
import { useState } from "react";
import { dateRange } from "@getbroccoli/web-sdk/format";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { fortnightFrom, LoadFailed, type TodayCardProps } from "@getbroccoli/web-sdk/today";
import { Button, Card } from "@getbroccoli/web-sdk/ui";

import { TodayWhosOutDocument, type TodayWhosOutQuery } from "../__generated__/graphql";

import { t } from "../i18n";
import { teamOf, type TeamMember } from "./teamOf";
import { whosOutSoon } from "./whosOutSoon";

type Person = TodayWhosOutQuery["peopleOut"][number];
type Scope = "team" | "everyone";

/** Today's Who's out, once the fortnight has loaded. */
export function WhosOutCard({ viewerId, today }: TodayCardProps) {
  const { data, error, refetch } = useQuery(TodayWhosOutDocument, {
    variables: fortnightFrom(today),
    // While hidden, a nudge about someone's time off does not drop the cached list of people.
    fetchPolicy: "cache-and-network",
    context: { readAgainOn: ["time_off", "employee"] },
  });
  if (!data) {
    return (
      <Card title={t("today.out.title")}>
        {error && <LoadFailed onRetry={() => void refetch()} />}
      </Card>
    );
  }
  const managerId = data.me?.employee?.manager?.id ?? null;
  const hasTeam = managerId !== null || data.directReports.edges.length > 0;
  return (
    <WhosOut
      people={data.peopleOut.filter(({ id }) => id !== viewerId)}
      viewer={viewerId && hasTeam ? { id: viewerId, managerId } : null}
      today={today}
    />
  );
}

type Props = {
  people: readonly Person[];
  /** Null for a viewer without a team. */
  viewer: TeamMember | null;
  today: string;
};

/**
 * Others' approved time off today and in the next two weeks, for the viewer's team or everyone;
 * each person opens their panel.
 */
function WhosOut({ people, viewer, today }: Props) {
  const [chosen, setScope] = useState<Scope>("team");
  // Without a team, or once it is gone, everyone is the only choice.
  const scope = viewer ? chosen : "everyone";
  const team = viewer && scope === "team" ? teamOf(people, viewer) : null;
  const out = whosOutSoon(team ? people.filter(({ id }) => team.has(id)) : people, today);
  const nobody = out.today.length === 0 && out.upcoming.length === 0;

  return (
    <Card
      title={t("today.out.title")}
      action={
        <>
          {viewer && (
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
                        {...personPath(person.id)}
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
