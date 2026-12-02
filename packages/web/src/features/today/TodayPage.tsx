import { useFragment, useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";

import { Today_EmployeeFragmentDoc, TodayPeopleDocument } from "@/__generated__/graphql";
import { Card } from "@/components/ui/card";
import { TasksNeedingYouCard } from "@/features/tasks";
import { companyToday } from "@/features/termsDisplay";
import { t } from "@/i18n";
import { weekdayDayMonth } from "@/lib/formatDate";
import { useWebModules } from "@/lib/modules";
import { PageHeader } from "@/shell";

import { ComingUpCard } from "./ComingUpCard";
import { LoadFailed } from "./LoadFailed";
import { partOfDay } from "./partOfDay";

/** The home page: what needs the person, each module's cards, and who starts soon. */
export function TodayPage() {
  const { me } = useRouteContext({ from: "/_authenticated" });
  // The session already read the employee, so the greeting renders at once.
  const employee = useFragment({ fragment: Today_EmployeeFragmentDoc, from: me.employee });
  const firstName = me.employee && employee.complete ? employee.data.firstName : null;
  const viewerId = me.employee?.id ?? null;
  const part = partOfDay(new Date());
  const today = companyToday();
  const cards = useWebModules().flatMap(({ id, today: card }) => (card ? [{ id, ...card }] : []));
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
          {cards.map(({ id, Main }) => Main && <Main key={id} viewerId={viewerId} today={today} />)}
        </div>
        <div className="flex flex-col gap-4">
          {cards.map(({ id, Side }) => Side && <Side key={id} viewerId={viewerId} today={today} />)}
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
