import { useFragment, useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";
import { weekdayDayMonth } from "@getbroccoli/web-sdk/format";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { LoadFailed } from "@getbroccoli/web-sdk/today";
import { Card } from "@getbroccoli/web-sdk/ui";

import { Today_EmployeeFragmentDoc, TodayPeopleDocument } from "@/__generated__/graphql";
import { DecidedForYouCard, TasksNeedingYouCard } from "@/features/tasks";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { ComingUpCard } from "./ComingUpCard";
import { partOfDay } from "./partOfDay";
import { todayCards } from "./todayCards";

/** The home page: what needs the person, each module's cards, and who starts soon. */
export function TodayPage() {
  const { me } = useRouteContext({ from: "/_authenticated" });
  // The session already read the employee, so the greeting renders at once.
  const employee = useFragment({ fragment: Today_EmployeeFragmentDoc, from: me.employee });
  const firstName = me.employee && employee.complete ? employee.data.firstName : null;
  const viewerId = me.employee?.id ?? null;
  const part = partOfDay(new Date());
  const today = companyToday();
  const cards = todayCards.useParts();
  // People join and change without a write here, so revisits read it again.
  const { data, error, refetch } = useQuery(TodayPeopleDocument, {
    fetchPolicy: "cache-and-network",
  });
  const people = data?.employees.edges.map(({ node }) => node);

  return (
    <div className="flex max-w-6xl flex-col">
      <PageHeader
        title={
          firstName
            ? t(`today.greeting.${part}.named`, { name: firstName })
            : t(`today.greeting.${part}`)
        }
        description={weekdayDayMonth(today)}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-4">
          <TasksNeedingYouCard today={today} />
          {cards.map(({ Main }, i) => Main && <Main key={i} viewerId={viewerId} today={today} />)}
        </div>
        <div className="flex flex-col gap-4">
          {cards.map(({ Side }, i) => Side && <Side key={i} viewerId={viewerId} today={today} />)}
          <DecidedForYouCard />
          {people ? (
            <ComingUpCard people={people} today={today} />
          ) : (
            error && (
              <Card title={t("today.comingUp.title")}>
                <LoadFailed onRetry={() => void refetch()} />
              </Card>
            )
          )}
        </div>
      </div>
    </div>
  );
}
